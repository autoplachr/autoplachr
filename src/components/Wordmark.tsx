// Official AUTOPLAC.HR wordmark (transparent vector, Light-First system).
// Renders the light variant on light surfaces and the dark variant under
// `html.dark`; the A4 print sheet uses the mono variant separately.
export function Wordmark({ height = 26, className = "" }: { height?: number; className?: string }) {
  return (
    <>
      <img
        src="/brand/logo-light.svg"
        alt=""
        width={Math.round(height * 5.26)}
        height={height}
        style={{ height }}
        className={"w-auto dark:hidden " + className}
        decoding="async"
      />
      <img
        src="/brand/logo-dark.svg"
        alt=""
        width={Math.round(height * 5.26)}
        height={height}
        style={{ height }}
        className={"hidden w-auto dark:block " + className}
        decoding="async"
      />
    </>
  );
}
