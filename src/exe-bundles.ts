// Loads the scripts of eXeLearning vendored in app/public/exelearning, in the
// browser and in Node alike.
export const EXELEARNING_BASE_PATH = 'exelearning';

const loadedScriptUrls = new Set<string>();

export function resolvePublicUrl(path: string): string {
  const normalizedPath = path.replace(/^\/+/, '');
  const baseUrl = import.meta.env?.BASE_URL ?? '/';
  return new URL(normalizedPath, new URL(baseUrl, 'http://localhost/')).pathname;
}

export function loadScript(src: string): Promise<void> {
  if (isNodeLikeRuntime()) {
    if (loadedScriptUrls.has(src)) {
      return Promise.resolve();
    }

    return (async () => {
      const response = await fetch(src);
      if (!response.ok) {
        throw new Error(`No se ha podido cargar ${src}`);
      }
      const code = await response.text();
      globalThis.eval(`${code}\n//# sourceURL=${src}`);
      loadedScriptUrls.add(src);
    })();
  }

  const existing = document.querySelector<HTMLScriptElement>(`script[data-exe-src="${src}"]`);
  if (existing) {
    if (existing.dataset.loaded === 'true') {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`No se ha podido cargar ${src}`)), { once: true });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.exeSrc = src;
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true';
      resolve();
    }, { once: true });
    script.addEventListener('error', () => reject(new Error(`No se ha podido cargar ${src}`)), { once: true });
    document.head.append(script);
  });
}

export function isNodeLikeRuntime(): boolean {
  return typeof process !== 'undefined' && !!process.versions?.node;
}
