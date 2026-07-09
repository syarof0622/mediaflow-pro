import { getRuntimeConfig } from './runtimeConfig';

export const isCustomerMode = (): boolean => {
  const config = getRuntimeConfig();
  return config?.DISTRIBUTION_MODE === 'customer';
};

export const isOwnerMode = (): boolean => {
  const config = getRuntimeConfig();
  return config?.DISTRIBUTION_MODE === 'owner';
};

export const isDevelopmentMode = (): boolean => {
  const config = getRuntimeConfig();
  return config?.DISTRIBUTION_MODE === 'development';
};
