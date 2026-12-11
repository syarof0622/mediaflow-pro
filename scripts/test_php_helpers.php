<?php
declare(strict_types=1);

/**
 * Behavioural tests for shared PHP helpers in api/_auth-helper.php.
 * Run with: php scripts/test_php_helpers.php
 */

require __DIR__ . '/../api/_auth-helper.php';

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

if ($failures > 0) {
    echo "\n{$failures} PHP helper test(s) failed.\n";
    exit(1);
}
echo "\nAll PHP helper tests passed.\n";
