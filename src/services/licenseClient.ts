import { getRuntimeConfig } from '../lib/runtimeConfig';

export interface LicenseValidationPayload {
  license_key?: string;
  license_token?: string;
  domain: string;
  install_id: string;
  app_id: string;
  app_version: string;
  database_version: string;
}

export const licenseClient = {
  async activateLicense(payload: LicenseValidationPayload): Promise<any> {
    const config = getRuntimeConfig();
    if (!config?.LICENSE_SERVER_URL) {
      throw new Error('not_configured');
    }
    
    try {
      const response = await fetch(`${config.LICENSE_SERVER_URL}/api/license/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || 'activation_failed');
      }
      
      return response.json();
    } catch (err: any) {
      if (err.message === 'not_configured' || err.message === 'activation_failed') {
        throw err;
      }
      throw new Error('server_unreachable');
    }
  },

  async validateLicense(payload: LicenseValidationPayload): Promise<any> {
    const config = getRuntimeConfig();
    if (!config?.LICENSE_SERVER_URL) {
      // [SECURITY] Fail-closed: no license server URL = not valid
      // Previously returned { valid: true } which was a security bypass
      return { valid: false, message: 'License server not configured' };
    }
    
    try {
      const response = await fetch(`${config.LICENSE_SERVER_URL}/api/license/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      if (!response.ok) {
         throw new Error('invalid_license');
      }
      
      return response.json();
    } catch (err: any) {
      if (err.message === 'invalid_license') throw err;
      // [SECURITY] Always fail-closed regardless of distribution mode.
      // Previously fail-opened for development/owner mode which was exploitable
      // by changing DISTRIBUTION_MODE in runtime-config.json.
      return { valid: false, message: 'License server unreachable' };
    }
  },

  async fetchUpgradeNotices(payload: LicenseValidationPayload): Promise<any[]> {
    const config = getRuntimeConfig();
    if (!config?.LICENSE_SERVER_URL) return [];
    
    try {
      const response = await fetch(`${config.LICENSE_SERVER_URL}/api/license/upgrade-notices?app_id=${encodeURIComponent(payload.app_id)}&version=${encodeURIComponent(payload.app_version)}`);
      if (!response.ok) return [];
      return response.json();
    } catch (err) {
      return [];
    }
  }
};
