import dns from 'dns';

const resolver = new dns.Resolver();
resolver.setServers(['1.1.1.1', '8.8.8.8']);

console.log('Resolving zhtknwnpaahcacmccluz.supabase.co...');
resolver.resolve4('zhtknwnpaahcacmccluz.supabase.co', (err, addresses) => {
  if (err) {
    console.error('DNS Resolve Error:', err);
  } else {
    console.log('Resolved addresses:', addresses);
  }
});
