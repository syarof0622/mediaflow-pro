<?php
declare(strict_types=1);

/**
 * End-to-end test of the Instagram token-only connection against a fake Meta Graph server.
 * Run with: php scripts/test_instagram_sync.php
 * The production engine is copied with its two Graph hosts pointed at the fake server; production code is untouched.
 */

require __DIR__ . '/../api/_auth-helper.php';

$failures = 0;
$check = static function (string $name, $expected, $actual) use (&$failures): void {
    if ($expected === $actual) { echo "ok   - {$name}\n"; return; }
    $failures++;
    echo "FAIL - {$name}\n       expected: " . var_export($expected, true) . "\n       actual:   " . var_export($actual, true) . "\n";
};

$port = random_int(20000, 40000);
$proc = proc_open(
    [PHP_BINARY, '-S', "127.0.0.1:{$port}", __DIR__ . '/fixtures/fake-meta-graph.php'],
    [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
    $pipes
);
register_shutdown_function(static function () use ($proc): void { if (is_resource($proc)) proc_terminate($proc); });
for ($i = 0; $i < 50; $i++) {
    $sock = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.2);
    if ($sock) { fclose($sock); break; }
    usleep(100000);
}

$engine = file_get_contents(__DIR__ . '/../api/_social-sync-engine.php');
$engine = str_replace(
    ['https://graph.facebook.com/', 'https://graph.instagram.com/'],
    ["http://127.0.0.1:{$port}/fb/", "http://127.0.0.1:{$port}/ig/"],
    $engine
);
$tmp = tempnam(sys_get_temp_dir(), 'ig_engine_') . '.php';
file_put_contents($tmp, $engine);
register_shutdown_function(static function () use ($tmp): void { @unlink($tmp); });
require $tmp;

$sync = static function (string $token, array $config = [], string $handle = '') {
    return mfp_social_sync_instagram(['platform' => 'instagram', 'handle' => $handle, 'config' => $config], ['access_token' => $token], []);
};

foreach ([
    'Instagram-only token (EAAR…, no Facebook Page)' => ['EAAR_IGONLY', 'facebook'],
    'Facebook user token with a linked Page (EAAG…)' => ['EAAG_PAGE', 'facebook'],
    'Facebook Login for Business token (EAARM…, /me is a Facebook user)' => ['EAARM_BIZ', 'facebook'],
    'Instagram-scoped token (EAARM…, followers_count rejected, debug_token refused)' => ['EAARM_IGUSER', 'facebook', 0],
    'Instagram Login token (IGAA…)' => ['IGAA_abcdefghijklmnopqrstuvwxyz0123', 'instagram_login'],
] as $label => $spec) {
    [$token, $api] = $spec;
    $expectedFollowers = $spec[2] ?? 4321;
    $out = $sync($token);
    $conn = $out['connection'];
    $check("{$label}: account found from the token alone", '@pendidikan_madrasah', $conn['handle']);
    $check("{$label}: IG Business Account ID discovered", '17841405942643766', $conn['config']['ig_user_id']);
    $check("{$label}: API route remembered", $api, $conn['config']['api']);
    $check("{$label}: followers read when the token exposes them", $expectedFollowers, $conn['followers_count']);
    $m = $out['metrics'][0] ?? [];
    $check("{$label}: insights arrive even when 'views' is rejected", [120, 3, 1, 10], [$m['reach'] ?? null, $m['saves'] ?? null, $m['shares'] ?? null, $m['likes'] ?? null]);
    $again = $sync($token, $conn['config'], $conn['handle']);
    $check("{$label}: next Sync (saved config) still works", 1, count($again['metrics']));
}

try {
    $sync('BAD');
    $check('invalid token is rejected', 'exception', 'no exception');
} catch (RuntimeException $e) {
    $check('invalid token explains itself', true, str_contains($e->getMessage(), 'Invalid OAuth access token') && str_contains($e->getMessage(), 'buat token baru'));
}

// Manual account ID (Lanjutan) works with the Facebook-Login-for-Business token even when discovery would not.
$manual = $sync('EAARM_NOACCESS', ['ig_user_id' => '17841405942643766']);
$check('manual ID: account read with the pasted token', '@pendidikan_madrasah', $manual['connection']['handle']);
$check('manual ID: metrics synced', 1, count($manual['metrics']));

// When nothing works the message says where it stopped.
try {
    $sync('EAARM_NOACCESS');
    $check('token without Instagram access is rejected', 'exception', 'no exception');
} catch (RuntimeException $e) {
    $check('failure message carries a diagnosis', true, str_contains($e->getMessage(), 'diagnosa') && str_contains($e->getMessage(), 'akun_ig_di_token=0') && str_contains($e->getMessage(), 'Lanjutan'));
}

// Insights refused by Meta: posts still arrive, and the reason is reported instead of silent zeros.
$noIns = $sync('EAARM_IGUSER_NOINS');
$check('no insights permission: posts and likes still synced', [1, 10, 0], [count($noIns['metrics']), $noIns['metrics'][0]['likes'] ?? null, $noIns['metrics'][0]['reach'] ?? null]);
$check('no insights permission: Meta reason is stored for the UI', true, str_contains((string) ($noIns['connection']['config']['insights_error'] ?? ''), '(#10)'));
$check('no insights permission: token permissions listed with what is missing', true, str_contains((string) ($noIns['connection']['config']['insights_error'] ?? ''), 'izin token: instagram_basic') && str_contains((string) ($noIns['connection']['config']['insights_error'] ?? ''), 'belum ada: pages_read_engagement'));
$check('no insights permission: reason shows in the sync summary', true, str_contains($noIns['summary'], 'reach/views kosong'));
$withIns = $sync('EAARM_IGUSER');
$check('insights available: error is cleared', [true, null], [array_key_exists('insights_error', $withIns['connection']['config']), $withIns['connection']['config']['insights_error']]);

// A busy account: media is paged (5 posts over 3 pages here) and every post gets its insights.
$many = $sync('EAARM_IGUSER_MANY');
$check('paging: all pages are read', 5, count($many['metrics']));
$check('sync hands the post list to reconciliation', [['m1'], true], [$withIns['reconcile']['keep_ids'] ?? null, ($withIns['reconcile']['since'] ?? '') !== '']);
$check('comments: a full thread is pulled for sentiment analysis (not just 4)', 3, count($withIns['mentions'] ?? []));
$check('paging: every post has reach from insights', [120, 120, 120, 120, 120], array_map(static fn($m) => $m['reach'], $many['metrics']));
$check('paging: summary reports the full count', true, str_contains($many['summary'], 'Synced 5 Instagram posts'));

if ($failures > 0) {
    echo "\n{$failures} Instagram sync test(s) failed.\n";
    exit(1);
}
echo "\nAll Instagram sync tests passed.\n";
