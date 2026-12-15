<?php
declare(strict_types=1);

/**
 * Salin berkas MediaFlow (folder storage/ di hosting cPanel, dilayani cloud.jtrends.web.id) ke Cloudflare R2
 * sebagai backup. CLI only (Cron Job cPanel). Hanya berkas baru/berubah yang diunggah; sisa pekerjaan
 * dilanjutkan pada jalannya berikutnya, jadi aman untuk folder besar.
 *
 *   php api/r2-storage-sync.php            # sinkron (batas waktu 4 menit per jalan)
 *   php api/r2-storage-sync.php --dry-run  # hanya hitung, tidak mengunggah
 *   php api/r2-storage-sync.php --test     # cek koneksi R2 saja
 *
 * Config (config/storage-config.php di server yang sama dengan folder storage/):
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 *   opsional: R2_FILES_PREFIX (default "files"), R2_FILES_RETENTION_DAYS (default 30; berkas yang sudah
 *   dihapus dari hosting tetap disimpan di R2 selama itu).
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

require_once __DIR__ . '/_r2-helper.php';

/** @return array<string,array{0:int,1:int}> path relatif => [ukuran, mtime] */
function sync_scan(string $storage): array {
    $out = [];
    if (!is_dir($storage)) return $out;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($storage, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::LEAVES_ONLY);
    $base = strlen(rtrim($storage, '/')) + 1;
    foreach ($it as $f) {
        if (!$f->isFile() || $f->isLink()) continue;
        $rel = substr($f->getPathname(), $base);
        if (!sync_valid_rel($rel)) continue;
        $out[$rel] = [(int) $f->getSize(), (int) $f->getMTime()];
    }
    return $out;
}

/** Hanya segmen aman (sama dengan aturan upload.php); berkas titik (.htaccess, dll.) dilewati. */
function sync_valid_rel(string $rel): bool {
    foreach (explode('/', $rel) as $seg) {
        if ($seg === '' || $seg[0] === '.' || !preg_match('/^[A-Za-z0-9_.-]+$/', $seg)) return false;
    }
    return true;
}

/** Berkas yang perlu diunggah: belum ada di state atau ukuran/mtime berubah; terbaru lebih dulu. */
function sync_pending(array $local, array $stateFiles): array {
    $todo = [];
    foreach ($local as $rel => [$size, $mtime]) {
        $s = $stateFiles[$rel] ?? null;
        if ($s === null || (int) $s[0] !== $size || (int) $s[1] !== $mtime) $todo[$rel] = $mtime;
    }
    arsort($todo);
    return array_keys($todo);
}

/**
 * Berkas yang hilang dari hosting: dicatat sejak kapan, dan baru boleh dihapus dari R2 setelah masa simpan.
 * @return array{missing:array<string,int>,delete:string[]}
 */
function sync_missing(array $local, array $stateFiles, array $missing, int $now, int $retentionDays): array {
    $delete = [];
    foreach ($stateFiles as $rel => $_) {
        if (isset($local[$rel])) { unset($missing[$rel]); continue; }
        $missing[$rel] = (int) ($missing[$rel] ?? $now);
        if ($now - $missing[$rel] >= $retentionDays * 86400) $delete[] = $rel;
    }
    foreach (array_keys($missing) as $rel) if (!isset($stateFiles[$rel])) unset($missing[$rel]);
    return ['missing' => $missing, 'delete' => $delete];
}

function sync_log(string $msg): void {
    echo '[' . gmdate('Y-m-d H:i:s') . ' UTC] ' . $msg . "\n";
}

function sync_save_state(string $path, array $state): void {
    $tmp = $path . '.tmp';
    if (@file_put_contents($tmp, json_encode($state, JSON_UNESCAPED_SLASHES), LOCK_EX) !== false) @rename($tmp, $path);
}

function sync_main(array $argv): int {
    @set_time_limit(0);
    @ini_set('memory_limit', '256M');
    $root = getenv('MFP_APP_ROOT') ?: dirname(__DIR__);
    if (!defined('MFP_INTERNAL')) define('MFP_INTERNAL', true);
    $privatePath = $root . '/config/storage-config.php';
    $private = is_file($privatePath) ? require $privatePath : [];
    if (!is_array($private)) $private = [];
    $cfg = r2_config($private);
    if ($cfg === null) {
        sync_log('R2 belum dikonfigurasi (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET di config/storage-config.php).');
        return 2;
    }
    $filesPrefix = trim((string) ($private['R2_FILES_PREFIX'] ?? 'files'), '/') ?: 'files';
    $retentionDays = max(2, min(365, (int) ($private['R2_FILES_RETENTION_DAYS'] ?? 30) ?: 30));

    if (in_array('--test', $argv, true)) {
        $tmp = tempnam(sys_get_temp_dir(), 'r2t');
        file_put_contents($tmp, 'ok ' . gmdate('c'));
        $key = $filesPrefix . '/_test/ping.txt';
        [$st, $body] = r2_request($cfg, 'PUT', $key, [], $tmp);
        @unlink($tmp);
        if ($st < 200 || $st >= 300) { sync_log("Tulis gagal (HTTP $st): " . substr($body, 0, 300)); return 1; }
        [$st2] = r2_request($cfg, 'DELETE', $key);
        sync_log("R2 OK: tulis dan hapus berhasil (bucket {$cfg['bucket']}, hapus HTTP $st2).");
        return 0;
    }

    $storage = $root . '/storage';
    $cacheDir = $root . '/cache';
    if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);
    $lock = @fopen($cacheDir . '/r2-storage-sync.lock', 'c+');
    if ($lock === false || !flock($lock, LOCK_EX | LOCK_NB)) {
        sync_log('Sinkron lain masih berjalan, dilewati.');
        return 0;
    }
    $statePath = $cacheDir . '/r2-storage-sync.json';
    $state = is_file($statePath) ? json_decode((string) file_get_contents($statePath), true) : null;
    $state = is_array($state) ? $state : [];
    $files = is_array($state['files'] ?? null) ? $state['files'] : [];
    $missing = is_array($state['missing'] ?? null) ? $state['missing'] : [];

    $dry = in_array('--dry-run', $argv, true);
    $now = time();
    $local = sync_scan($storage);
    $pending = sync_pending($local, $files);
    sync_log(sprintf('Hosting: %d berkas; belum/berubah di R2: %d%s', count($local), count($pending), $dry ? ' (dry-run)' : ''));
    if ($dry) return 0;

    $deadline = $now + (int) (getenv('MFP_SYNC_BUDGET') ?: 240);
    $uploaded = 0; $bytes = 0; $failed = 0; $streak = 0;
    foreach ($pending as $rel) {
        if (time() >= $deadline) break;
        $path = $storage . '/' . $rel;
        [$size, $mtime] = $local[$rel];
        [$st, $body] = r2_request($cfg, 'PUT', $filesPrefix . '/' . $rel, [], $path, 600);
        if ($st >= 200 && $st < 300) {
            $files[$rel] = [$size, $mtime, $now];
            $uploaded++; $bytes += $size; $streak = 0;
            if ($uploaded % 25 === 0) sync_save_state($statePath, ['files' => $files, 'missing' => $missing]);
        } else {
            $failed++; $streak++;
            sync_log("  GAGAL $rel (HTTP $st): " . substr($body, 0, 150));
            if ($streak >= 5) { sync_log('Lima kegagalan berturut-turut, dihentikan.'); break; }
        }
    }

    $plan = ['missing' => $missing, 'delete' => []];
    if (count($local) === 0 && count($files) > 0) {
        sync_log('Peringatan: folder storage/ kosong padahal sebelumnya ada isi; penghapusan di R2 dilewati.');
    } else {
        $plan = sync_missing($local, $files, $missing, $now, $retentionDays);
        foreach ($plan['delete'] as $rel) {
            [$st] = r2_request($cfg, 'DELETE', $filesPrefix . '/' . $rel);
            if ($st >= 200 && $st < 300) { unset($files[$rel], $plan['missing'][$rel]); }
        }
        if ($plan['delete']) sync_log('Retensi: ' . count($plan['delete']) . " berkas yang sudah dihapus dari hosting > {$retentionDays} hari dibersihkan di R2.");
    }
    sync_save_state($statePath, ['files' => $files, 'missing' => $plan['missing'], 'last_run' => gmdate('c')]);

    $left = count(sync_pending($local, $files));
    sync_log(sprintf('Diunggah %d berkas (%.1f MB), gagal %d, tersisa %d.', $uploaded, $bytes / 1048576, $failed, $left));
    return $failed > 0 ? 1 : 0;
}

if (!defined('MFP_R2_NO_MAIN')) {
    exit(sync_main($argv ?? []));
}
