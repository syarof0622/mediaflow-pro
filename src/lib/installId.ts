export const getInstallId = (): string => {
  const STORAGE_KEY = 'mediaflow_install_id';
  let installId = localStorage.getItem(STORAGE_KEY);
  
  if (!installId) {
    // Generate a secure UUID-like string or fallback to secure token
    let uuid;
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      uuid = crypto.randomUUID();
    } else {
      const array = new Uint8Array(16);
      window.crypto.getRandomValues(array);
      uuid = Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    
    installId = `MFP-INSTALL-${uuid}`;
    localStorage.setItem(STORAGE_KEY, installId);
  }
  
  return installId;
};
