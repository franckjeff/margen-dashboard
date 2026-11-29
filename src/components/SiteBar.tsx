// The slim bar across the top of every page, signed in or not: a way back to marinegeneration.com. It opens in a new
// tab, so nothing open in the Dashboard is lost.
export function SiteBar() {
  return (
    <div className="site-bar">
      <a href="https://marinegeneration.com" target="_blank" rel="noreferrer">
        ← marinegeneration.com
      </a>
    </div>
  );
}
