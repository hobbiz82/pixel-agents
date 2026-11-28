/**
 * mptl fork: which build is running. `esbuild.js` inlines the three values at
 * build time (each must stay a literal `process.env.X` read for that to work);
 * a run from source has no stamp and reports empty strings.
 */
export interface BuildInfo {
  version: string;
  /** Short commit of the checkout the bundle was built from, `+dirty` when it
   *  had uncommitted changes. */
  sha: string;
  /** ISO time of the build. */
  buildTime: string;
}

export function buildInfo(): BuildInfo {
  return {
    version: process.env.PIXEL_AGENTS_VERSION ?? '',
    sha: process.env.PIXEL_AGENTS_SHA ?? '',
    buildTime: process.env.PIXEL_AGENTS_BUILD_TIME ?? '',
  };
}
