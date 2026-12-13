/* پیش‌نمایش مرورگری. این حالت هرگز به API یا حساب اصلی درخواست نمی‌فرستد. */
export const isPreview = typeof location !== 'undefined'
  && new URLSearchParams(location.search).get('demo') === '1';

export const PREVIEW_PROFILE = {
  id: 'preview.local', full_name: '', role: 'user',
};
