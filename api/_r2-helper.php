<?php
declare(strict_types=1);

/**
 * Helper Cloudflare R2 (S3-compatible, AWS SigV4) untuk skrip CLI: r2-backup.php dan r2-storage-sync.php.
 * Tidak punya efek samping saat di-include dan tidak bisa diakses dari web (nama berawalan underscore).
 */

function r2_uri_encode(string $s, bool $keepSlash = false): string {
    $out = rawurlencode($s);
    return $keepSlash ? str_replace('%2F', '/', $out) : $out;
}

/** @return array{headers:string[],url:string,canonical:string,signature:string} */
function r2_sign(string $method, string $host, string $path, array $query, string $payloadHash, string $accessKey, string $secret, ?int $now = null, string $region = 'auto', string $scheme = 'https'): array {
    $now = $now ?? time();
    $amzDate = gmdate('Ymd\THis\Z', $now);
    $date = gmdate('Ymd', $now);
    ksort($query);
    $qs = [];
    foreach ($query as $k => $v) {
        $qs[] = r2_uri_encode((string) $k) . '=' . r2_uri_encode((string) $v);
    }
    $canonicalQuery = implode('&', $qs);
    $canonicalUri = r2_uri_encode($path, true);
    $signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    $canonicalHeaders = "host:$host\nx-amz-content-sha256:$payloadHash\nx-amz-date:$amzDate\n";
    $canonical = implode("\n", [$method, $canonicalUri, $canonicalQuery, $canonicalHeaders, $signedHeaders, $payloadHash]);
    $scope = "$date/$region/s3/aws4_request";
    $toSign = implode("\n", ['AWS4-HMAC-SHA256', $amzDate, $scope, hash('sha256', $canonical)]);
    $kDate = hash_hmac('sha256', $date, 'AWS4' . $secret, true);
    $kRegion = hash_hmac('sha256', $region, $kDate, true);
    $kService = hash_hmac('sha256', 's3', $kRegion, true);
    $kSigning = hash_hmac('sha256', 'aws4_request', $kService, true);
    $signature = hash_hmac('sha256', $toSign, $kSigning);
    $auth = "AWS4-HMAC-SHA256 Credential=$accessKey/$scope, SignedHeaders=$signedHeaders, Signature=$signature";
    return [
        'headers' => ["Authorization: $auth", "x-amz-content-sha256: $payloadHash", "x-amz-date: $amzDate"],
        'url' => $scheme . '://' . $host . $canonicalUri . ($canonicalQuery !== '' ? '?' . $canonicalQuery : ''),
        'canonical' => $canonical,
        'signature' => $signature,
    ];
}

/** @return array{0:int,1:string} status, body */
function r2_request(array $cfg, string $method, string $key, array $query = [], ?string $file = null, int $timeout = 120): array {
    $path = '/' . $cfg['bucket'] . ($key !== '' ? '/' . $key : '');
    $payloadHash = $file !== null ? hash_file('sha256', $file) : hash('sha256', '');
    $sig = r2_sign($method, $cfg['host'], $path, $query, (string) $payloadHash, $cfg['access'], $cfg['secret'], null, 'auto', $cfg['scheme'] ?? 'https');
    $ch = curl_init($sig['url']);
    $opts = [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $sig['headers'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10,
    ];
    $fh = null;
    if ($file !== null) {
        $fh = fopen($file, 'rb');
        $opts[CURLOPT_UPLOAD] = true;
        $opts[CURLOPT_INFILE] = $fh;
        $opts[CURLOPT_INFILESIZE] = filesize($file);
    }
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    if ($body === false) $body = curl_error($ch);
    curl_close($ch);
    if (is_resource($fh)) fclose($fh);
    return [$status, (string) $body];
}

/** @return string[] semua key di bawah prefix */
function r2_list(array $cfg, string $prefix): array {
    $keys = [];
    $token = '';
    for ($i = 0; $i < 200; $i++) {
        $q = ['list-type' => '2', 'prefix' => $prefix];
        if ($token !== '') $q['continuation-token'] = $token;
        [$st, $body] = r2_request($cfg, 'GET', '', $q, null, 60);
        if ($st !== 200) throw new RuntimeException("R2 list gagal ($st): " . substr($body, 0, 200));
        if (preg_match_all('#<Key>(.*?)</Key>#s', $body, $m)) {
            foreach ($m[1] as $k) $keys[] = html_entity_decode($k, ENT_QUOTES | ENT_XML1);
        }
        if (preg_match('#<IsTruncated>true</IsTruncated>#', $body) && preg_match('#<NextContinuationToken>(.*?)</NextContinuationToken>#s', $body, $t)) {
            $token = html_entity_decode($t[1], ENT_QUOTES | ENT_XML1);
        } else {
            break;
        }
    }
    return $keys;
}

/** Key yang tanggalnya (backups/YYYY-MM-DD/...) lebih tua dari cutoff 'YYYY-MM-DD'. */
function r2_expired_keys(array $keys, string $prefix, string $cutoff): array {
    $out = [];
    $re = '#^' . preg_quote(trim($prefix, '/'), '#') . '/(\d{4}-\d{2}-\d{2})/#';
    foreach ($keys as $k) {
        if (preg_match($re, $k, $m) && strcmp($m[1], $cutoff) < 0) $out[] = $k;
    }
    return $out;
}

function r2_config(array $private): ?array {
    $account = trim((string) ($private['R2_ACCOUNT_ID'] ?? ''));
    $access = trim((string) ($private['R2_ACCESS_KEY_ID'] ?? ''));
    $secret = trim((string) ($private['R2_SECRET_ACCESS_KEY'] ?? ''));
    $bucket = trim((string) ($private['R2_BUCKET'] ?? ''));
    if ($access === '' || $secret === '' || $bucket === '') return null;
    $endpoint = trim((string) ($private['R2_ENDPOINT'] ?? ''));
    $scheme = 'https';
    if ($endpoint !== '') {
        $host = preg_replace('#^https?://#', '', rtrim($endpoint, '/'));
        // http hanya untuk pengujian lokal; endpoint lain selalu https.
        if (str_starts_with($endpoint, 'http://') && preg_match('/^(127\.0\.0\.1|localhost)(:[0-9]{1,5})?$/', (string) $host)) $scheme = 'http';
    } elseif ($account !== '') {
        $host = $account . '.r2.cloudflarestorage.com';
    } else {
        return null;
    }
    if (!preg_match('/^[A-Za-z0-9.-]+(:[0-9]{1,5})?$/', (string) $host)) return null;
    $retention = (int) ($private['R2_BACKUP_RETENTION_DAYS'] ?? 30);
    return [
        'host' => (string) $host,
        'scheme' => $scheme,
        'access' => $access,
        'secret' => $secret,
        'bucket' => $bucket,
        'prefix' => trim((string) ($private['R2_BACKUP_PREFIX'] ?? 'backups'), '/') ?: 'backups',
        'retention' => max(2, min(365, $retention ?: 30)),
    ];
}

