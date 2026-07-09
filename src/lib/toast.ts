import { useAppStore } from '../store/appStore';

export const showToast = {
  success: (message: string) => {
    useAppStore.getState().showToast(message, 'success');
  },
  error: (message: string) => {
    useAppStore.getState().showToast(message, 'error');
  },
  info: (message: string) => {
    useAppStore.getState().showToast(message, 'info');
  }
};
