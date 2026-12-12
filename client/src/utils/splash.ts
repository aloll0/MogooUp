/** The opening splash lives in index.html; it fades out once the app is ready. */
declare global {
  interface Window {
    __hideSplash?: () => void;
  }
}

export const hideSplash = (): void => {
  window.__hideSplash?.();
};
