<?php
declare(strict_types=1);

/**
 * Behavioural tests for shared PHP helpers in api/_auth-helper.php.
 * Run with: php scripts/test_php_helpers.php
 */

require __DIR__ . '/../api/_auth-helper.php';
require __DIR__ . '/../api/_social-sync-engine.php';

$failures = 0;
$check = static function (string $name, $expected, $actual) use (&$failures): void {
    if ($expected === $actual) {
        echo "ok   - {$name}\n";
        return;
    }
    $failures++;
    echo "FAIL - {$name}\n       expected: " . var_export($expected, true) . "\n       actual:   " . var_export($actual, true) . "\n";
};

$cfg = static fn(array $private = [], array $runtime = []): array => [
    'private' => $private,
    'runtime' => $runtime + ['SUPABASE_URL' => 'https://x.supabase.co', 'SUPABASE_ANON_KEY' => 'anon'],
];

unset($_SERVER['HTTP_HOST']);

$check('APP_BASE_URL wins', 'https://app.customer.test',
    mfp_public_origin($cfg(['APP_BASE_URL' => 'https://App.Customer.test/'], ['VERIFIED_DOMAIN' => 'other.test'])));
$check('VERIFIED_DOMAIN bare host is used', 'https://verified.test',
    mfp_public_origin($cfg([], ['VERIFIED_DOMAIN' => 'verified.test'])));
$check('relative CPANEL_UPLOAD_URL is skipped', 'https://media.jtrends.web.id',
    mfp_public_origin($cfg([], ['CPANEL_UPLOAD_URL' => '/api/upload.php'])));
$check('absolute CPANEL_UPLOAD_URL gives its origin', 'https://upload.test:8443',
    mfp_public_origin($cfg([], ['CPANEL_UPLOAD_URL' => 'https://upload.test:8443/api/upload.php'])));
$check('example placeholder is ignored', 'https://verified.test',
    mfp_public_origin($cfg(['APP_BASE_URL' => 'https://management.example.com'], ['VERIFIED_DOMAIN' => 'verified.test'])));
$check('invalid host is ignored', 'https://media.jtrends.web.id',
    mfp_public_origin($cfg(['APP_BASE_URL' => 'https://bad host"><script>'])));

$_SERVER['HTTP_HOST'] = 'request-host.test';
$check('request host used when nothing is configured', 'https://request-host.test', mfp_public_origin($cfg()));
unset($_SERVER['HTTP_HOST']);

$check('falls back to original production origin', 'https://media.jtrends.web.id', mfp_public_origin($cfg()));

$dir = mfp_ensure_cache_dir('php-helper-test');
$check('cache subdirectory is created', true, is_dir($dir));
$htaccess = (string) @file_get_contents(dirname(__DIR__) . '/cache/.htaccess');
$check('cache root denies web access', true, str_contains($htaccess, 'Require all denied') || str_contains($htaccess, 'Deny from all'));
@rmdir($dir);

// --- social posts paging query (only the opened page is fetched) ---
$ws = '07b37719-6601-44e3-9819-490ad2f26903';
$parse = static function (string $query): array { parse_str($query, $out); return $out; };
$q1 = mfp_social_posts_query($ws, []);
$p1 = $parse($q1['query']);
$check('default page is 10 rows from offset 0', ['10', '0'], [$p1['limit'], $p1['offset']]);
$check('query is scoped to the workspace', 'eq.' . $ws, $p1['workspace_id']);
$check('newest posts first, stable order', 'published_at.desc.nullslast,id.asc', $p1['order']);
$p3 = $parse(mfp_social_posts_query($ws, ['page' => 3, 'page_size' => 25])['query']);
$check('page 3 of 25 starts at offset 50', ['25', '50'], [$p3['limit'], $p3['offset']]);
$check('page size is capped at 200', '200', $parse(mfp_social_posts_query($ws, ['page_size' => 99999])['query'])['limit']);
$check('page below 1 becomes page 1', '0', $parse(mfp_social_posts_query($ws, ['page' => -4])['query'])['offset']);
$check('website maps to the umami db platform', 'eq.umami', $parse(mfp_social_posts_query($ws, ['platform' => 'website'])['query'])['platform']);
$check('unknown platform is ignored', false, isset($parse(mfp_social_posts_query($ws, ['platform' => 'x;drop'])['query'])['platform']));
$check('format "all" adds no filter', false, isset($parse(mfp_social_posts_query($ws, ['format' => 'all'])['query'])['format']));
$check('format filter is a case-insensitive exact match', 'ilike.Video', $parse(mfp_social_posts_query($ws, ['format' => 'Video'])['query'])['format']);
$evil = mfp_social_posts_query($ws, ['q' => 'x),workspace_id.eq.other,(a', 'campaign_ids' => [
    '11111111-1111-4111-8111-111111111111', 'not-a-uuid', "1' or '1'='1",
]]);
$orVal = $parse($evil['query'])['or'];
$segments = explode(',', substr($orVal, 1, -1));
$check('search cannot add conditions (every condition is one of ours)', true, count($segments) === 3 && !array_filter(
    $segments,
    static fn(string $c): bool => !preg_match('/^(title\.ilike\.\*|format\.ilike\.\*|campaign_id\.in\.\()/', $c)
));
$check('search keeps its workspace scope', 'eq.' . $ws, $parse($evil['query'])['workspace_id']);
$check('only valid campaign UUIDs are used', true, str_contains($orVal, '11111111-1111-4111-8111-111111111111') && !str_contains($orVal, 'not-a-uuid') && !str_contains($orVal, "1'"));
$check('date filter keeps posts without a date', true, str_contains($parse(mfp_social_posts_query($ws, ['since' => '2026-11-01T00:00:00Z'])['query'])['or'], 'published_at.is.null'));

// ── Instagram: token-only connection (account is discovered from the token) ──
$check('Instagram-login token is recognised', true, mfp_social_ig_is_login_token('IGAAXyZ1234567890abcdefghijklmnop'));
$check('Facebook-login token is not an Instagram-login token', false, mfp_social_ig_is_login_token('EAAGm0PX4ZCpsBAxxxxxxxxxxxxxxxxxxxx'));
$check('empty token is not an Instagram-login token', false, mfp_social_ig_is_login_token(''));
$igPages = [
    ['id' => '1', 'name' => 'Page without IG', 'access_token' => 'tokNone'],
    ['id' => '2', 'name' => 'Page A', 'access_token' => 'tokA', 'instagram_business_account' => ['id' => '17841111', 'username' => 'brand_a', 'followers_count' => 1200]],
    ['id' => '3', 'name' => 'Page B', 'access_token' => 'tokB', 'instagram_business_account' => ['id' => '17842222', 'username' => 'Brand_B', 'followers_count' => 99]],
];
$check('first IG-linked page is picked by default', '17841111', mfp_social_ig_pick_account($igPages)['id'] ?? null);
$check('page token travels with the picked account', 'tokA', mfp_social_ig_pick_account($igPages)['page_token'] ?? null);
$check('@username picks the matching account (case-insensitive)', '17842222', mfp_social_ig_pick_account($igPages, '@brand_b')['id'] ?? null);
$check('unknown @username falls back to the first account', '17841111', mfp_social_ig_pick_account($igPages, 'someone_else')['id'] ?? null);
$check('no IG-linked page gives null', null, mfp_social_ig_pick_account([['id' => '1', 'access_token' => 't']]));
$check('followers are carried over as an int', 1200, mfp_social_ig_pick_account($igPages)['followers_count'] ?? null);

$check('debug_token yields the Instagram account IDs only', ['17841405942643766'], mfp_social_ig_ids_from_debug_token(['data' => ['granular_scopes' => [
    ['scope' => 'pages_show_list', 'target_ids' => ['5555555']],
    ['scope' => 'instagram_basic', 'target_ids' => ['17841405942643766']],
    ['scope' => 'instagram_manage_insights', 'target_ids' => ['17841405942643766', 'not-an-id']],
]]]));
$check('debug_token without granular scopes gives nothing', [], mfp_social_ig_ids_from_debug_token(['data' => ['is_valid' => true]]));
$check('malformed debug_token gives nothing', [], mfp_social_ig_ids_from_debug_token(['data' => ['granular_scopes' => 'x']]));


// --- Post reconciliation: stored posts must match what exists on the account, never counted twice ---
$check('url key: reel, post and tracking params are one identity', 'ig:ABC123',
    mfp_social_post_url_key('https://www.instagram.com/reel/ABC123/?utm_source=ig_web_copy_link'));
$check('url key: user-prefixed permalink matches the plain one', mfp_social_post_url_key('https://instagram.com/p/ABC123/'),
    mfp_social_post_url_key('https://www.instagram.com/pendidikan_madrasah/p/ABC123/'));

$mk = static fn(string $id, string $src, string $url, string $date) => ['platform' => 'instagram', 'external_post_id' => $id, 'source' => $src, 'post_url' => $url, 'published_at' => $date, 'title' => $id];
$snapFile = sys_get_temp_dir() . '/mfp_reconcile_' . bin2hex(random_bytes(4)) . '.json';
$reconcile = static function (array $rows, ?array $keep, string $since, array $urls = []) use ($snapFile): array {
    mfp_social_write_json($snapFile, ['connections' => [], 'metrics' => $rows, 'mentions' => [], 'logs' => []]);
    $res = mfp_social_reconcile_posts(['platform' => 'instagram', 'keep_ids' => $keep, 'since' => $since, 'api_urls' => $urls, 'snapshot_file' => $snapFile, 'db_ready' => false, 'workspace_id' => 'w']);
    $left = array_map(static fn($m) => $m['external_post_id'], mfp_social_read_json($snapFile)['metrics']);
    sort($left);
    return [$res, $left];
};

$rows = [
    $mk('A', 'api', 'https://www.instagram.com/p/AAA/', '2026-12-10T00:00:00+00:00'),
    $mk('B', 'api', 'https://www.instagram.com/p/BBB/', '2026-12-08T00:00:00+00:00'),   // deleted on Instagram, inside window
    $mk('C', 'api', 'https://www.instagram.com/p/CCC/', '2026-06-01T00:00:00+00:00'),   // older than the window: untouched
    $mk('csv_dupA', 'csv', 'https://instagram.com/p/AAA/?igsh=x', '2026-12-10T00:00:00+00:00'), // same post as A
    $mk('csv_collab', 'csv', 'https://www.instagram.com/p/COLLAB/', '2026-12-09T00:00:00+00:00'), // collab the API does not list
    $mk('man', 'manual', '', '2026-12-09T00:00:00+00:00'),
];
[$res, $left] = $reconcile($rows, ['A'], '2026-12-05T00:00:00+00:00', ['https://www.instagram.com/p/AAA/']);
$check('reconcile: deleted post dropped, CSV duplicate merged, others kept', ['A', 'C', 'csv_collab', 'man'], $left);
$check('reconcile: counts reported', [1, 1, false], [$res['removed_missing'], $res['removed_duplicates'], $res['skipped']]);
$check('reconcile: note is readable', true, str_contains($res['note'], 'sudah tidak ada di akun') && str_contains($res['note'], 'duplikat'));

[$res2, $left2] = $reconcile($rows, null, '', []);
$check('CSV dedupe-only mode never removes API posts or collab CSV rows', ['A', 'B', 'C', 'csv_collab', 'man'], $left2);

// A read that suddenly lacks most of the window is suspicious: nothing is deleted.
$many = [];
for ($i = 1; $i <= 12; $i++) $many[] = $mk("P$i", 'api', "https://www.instagram.com/p/P$i/", '2026-12-10T00:00:00+00:00');
[$res3, $left3] = $reconcile($many, ['P1', 'P2'], '2026-12-01T00:00:00+00:00');
$check('reconcile: mass disappearance is skipped, not deleted', [12, true], [count($left3), $res3['skipped']]);
$check('build_reconcile: empty read proves nothing', null, mfp_social_build_reconcile('instagram', []));
$bm = mfp_social_build_reconcile('instagram', [['external_post_id' => 'x', 'post_url' => 'u', 'published_at' => '2026-12-10T00:00:00+00:00'], ['external_post_id' => 'y', 'post_url' => 'v', 'published_at' => '2026-12-02T00:00:00+00:00']]);
$check('build_reconcile: window starts at the oldest post read', ['x', 'y', '2026-12-02T00:00:00+00:00'], [...$bm['keep_ids'], $bm['since']]);
@unlink($snapFile);

if ($failures > 0) {
    echo "\n{$failures} PHP helper test(s) failed.\n";
    exit(1);
}
echo "\nAll PHP helper tests passed.\n";
