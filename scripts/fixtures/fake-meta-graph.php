<?php
// Fake Meta Graph API used by scripts/test_instagram_sync.php. Mimics real rules: `user_id` only exists on the
// instagram host (the Facebook host answers (#100)), and `views` is rejected for some media.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$q = $_GET; $tok = $q['access_token'] ?? '';
header('Content-Type: application/json');
$err = fn($m,$c=100)=>print(json_encode(['error'=>['message'=>$m,'code'=>$c]]));
$isIg = str_starts_with($path, '/ig/');
$fields = explode(',', preg_replace('/\{.*$/', '', $q['fields'] ?? ''));
if ($tok === 'BAD') { http_response_code(400); $err('Invalid OAuth access token - Cannot parse access token',190); exit; }
$acct = ['id'=>'17841405942643766','username'=>'pendidikan_madrasah','name'=>'Pendidikan Madrasah','followers_count'=>4321,'media_count'=>2];
// EAARM_IGUSER = Instagram-scoped token on the Facebook host: /me is the IG account but rejects followers_count/media_count,
// debug_token is refused (token user is not an app developer) and there are no Pages.
if (str_starts_with($tok, 'EAARM_IGUSER')) {
  if (preg_match('#/debug_token$#', $path)) { http_response_code(400); $err('(#100) You must provide an app access token, or a user access token that is an owner or developer of the app'); exit; }
  if (preg_match('#/me/accounts$#', $path)) { echo json_encode(['data'=>[]]); exit; }
  if (!$isIg && preg_match('#(/me|/17841405942643766)$#', $path)) {
    foreach (['followers_count','media_count'] as $bad) { if (in_array($bad, $fields)) { http_response_code(400); $err("(#100) Tried accessing nonexisting field ($bad)"); exit; } }
    echo json_encode(array_intersect_key($acct, array_flip($fields))); exit;
  }
}
// EAARM_BIZ = Facebook Login for Business user token: /me is a Facebook *user* (no IG fields), IG account only in debug_token.
if (preg_match('#/debug_token$#', $path)) {
  if ($tok === 'EAARM_NOACCESS') { echo json_encode(['data'=>['is_valid'=>true,'granular_scopes'=>[['scope'=>'pages_show_list','target_ids'=>['5']]]]]); exit; }
  if ($tok === 'EAARM_BIZ') { echo json_encode(['data'=>['is_valid'=>true,'granular_scopes'=>[['scope'=>'pages_show_list','target_ids'=>['5']],['scope'=>'instagram_basic','target_ids'=>['17841405942643766']],['scope'=>'instagram_manage_insights','target_ids'=>['17841405942643766']]]]]); exit; }
  http_response_code(400); $err('Invalid OAuth access token',190); exit;
}
if (in_array($tok, ['EAARM_BIZ','EAARM_NOACCESS'], true) && preg_match('#/me/accounts$#', $path)) { echo json_encode(['data'=>[]]); exit; }
if (in_array($tok, ['EAARM_BIZ','EAARM_NOACCESS'], true) && preg_match('#/me$#', $path)) {
  foreach (['followers_count','username','media_count','instagram_business_account'] as $bad) {
    if (in_array($bad, $fields)) { http_response_code(400); $err("(#100) Tried accessing nonexisting field ($bad)"); exit; }
  }
  echo json_encode(['id'=>'u1','name'=>'Some User']); exit;
}
// token kinds: EAAR_IGONLY = instagram-only token valid on FB host as /me; EAAG_PAGE = user token with pages; IGAA_ = instagram login host only
if (preg_match('#/me/accounts$#', $path)) {
  if ($tok === 'EAAG_PAGE') { echo json_encode(['data'=>[['id'=>'9','access_token'=>'PAGETOK','instagram_business_account'=>$acct]]]); exit; }
  if ($tok === 'EAAR_IGONLY') { http_response_code(400); $err('(#100) Tried accessing nonexisting field (accounts) on node type (Instagram User)'); exit; }
  http_response_code(400); $err('Invalid OAuth access token',190); exit;
}
if (preg_match('#/me$#', $path)) {
  if (in_array('user_id', $fields) && !$isIg) { http_response_code(400); $err('(#100) Tried accessing nonexisting field (user_id)'); exit; }
  if ($tok === 'EAAR_IGONLY' && !$isIg) { echo json_encode(array_intersect_key($acct, array_flip($fields))); exit; }
  if (str_starts_with($tok,'IGAA') && $isIg) { echo json_encode(['user_id'=>$acct['id'],'username'=>$acct['username'],'name'=>$acct['name'],'followers_count'=>4321,'media_count'=>2]); exit; }
  http_response_code(400); $err('Invalid OAuth access token',190); exit;
}
if (preg_match('#/17841405942643766$#', $path) && $tok !== 'BAD') { echo json_encode(array_intersect_key($acct, array_flip($fields))); exit; }
if (preg_match('#/(17841405942643766|me)/media$#', $path)) {
  $mk = fn($id)=>['id'=>$id,'caption'=>"Post $id",'media_type'=>'IMAGE','permalink'=>"https://instagram.com/p/$id",'timestamp'=>'2026-12-10T00:00:00+0000','like_count'=>10,'comments_count'=>2];
  if (str_contains($tok, 'MANY')) {
    $after = $q['after'] ?? '';
    $pages = ['' => [['m1','m2'],'c2'], 'c2' => [['m3','m4'],'c3'], 'c3' => [['m5'],'']];
    [$ids, $next] = $pages[$after] ?? [[],''];
    $out = ['data'=>array_map($mk, $ids)];
    if ($next !== '') $out['paging'] = ['cursors'=>['after'=>$next], 'next'=>'https://graph.example/next'];
    echo json_encode($out); exit;
  }
  echo json_encode(['data'=>[$mk('m1')]]); exit;
}
if (preg_match('#/me/permissions$#', $path)) {
  echo json_encode(['data'=>[['permission'=>'instagram_basic','status'=>'granted'],['permission'=>'instagram_manage_insights','status'=>'granted'],['permission'=>'ads_read','status'=>'granted']]]); exit;
}
if (preg_match('#/m\\d+/insights$#', $path)) {
  if (str_contains($tok, 'NOINS')) { http_response_code(403); $err('(#10) Application does not have permission for this action', 10); exit; }
  $m = $q['metric'] ?? '';
  if (str_contains($m,'views')) { http_response_code(400); $err('(#100) views metric not supported for this media'); exit; }
  echo json_encode(['data'=>[['name'=>'reach','values'=>[['value'=>120]]],['name'=>'saved','values'=>[['value'=>3]]],['name'=>'shares','values'=>[['value'=>1]]]]]); exit;
}
if (preg_match('#/m\\d+/comments$#', $path)) {
  // A deep pull (limit=50) returns a real thread; the old tiny limit would have cut it to 1 comment.
  $n = (int) ($q['limit'] ?? 0) >= 50 ? 3 : 1;
  $rows = [];
  for ($i = 1; $i <= $n; $i++) { $rows[] = ['id'=>"c$i",'text'=>"Komentar $i mantap",'timestamp'=>'2026-12-11T00:00:00+0000','username'=>"user$i"]; }
  echo json_encode(['data'=>$rows]); exit;
}
http_response_code(404); $err('unknown path '.$path);
