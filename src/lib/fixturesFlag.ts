/** Design-time data, only in the dev server with `?fixtures=1`. Always false in production. */
export const FIXTURES =
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has("fixtures");
