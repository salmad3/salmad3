const remaining = (e, asOf) => Math.round((Date.parse(e.closes) - Date.parse(asOf)) / 86400000)
// The visible links are concise. Preserve the official title on each link and in the feed.
const shortTitle = (title) =>
  title
    .replace(
      /^Canada Deposit Insurance Corporation Differential Premiums By-law$/,
      'CDIC differential premiums',
    )
    .replace(
      /^Regulations Amending Certain Regulations Made Under the Customs Act$/,
      'Customs Act amendments',
    )
    .replace(
      /^Rules Amending Certain Rules Made Under the Tax Court of Canada Act$/,
      'Tax Court rules',
    )
    .replace(
      /^Regulations Amending the Clean Fuel Regulations and the Environmental Violations Administrative Monetary Penalties Regulations$/,
      'Clean fuel amendments',
    )
    .replace(
      /^Regulations Amending the Pari-Mutuel Betting Supervision Regulations$/,
      'Pari-mutuel betting supervision',
    )
    .replace(
      /^Guidelines Amending the Federal Child Support Guidelines$/,
      'Federal child support guidelines',
    )
    .replace(
      /^Use of French in Federally Regulated Private Businesses Regulations$/,
      'French in private businesses',
    )
function fit(s, t, w, size, face) {
  s.ctx.font = size + 'px OV' + face
  s.ctx.letterSpacing = '0px'
  if (s.ctx.measureText(t).width <= w) return t
  // Search on Unicode codepoints and measure the ellipsis as part of each candidate.
  const points = Array.from(t)
  let l = 0,
    r = points.length
  while (r - l > 1) {
    const m = Math.floor((r + l) / 2)
    if (s.ctx.measureText(points.slice(0, m).join('') + '…').width <= w) l = m
    else r = m
  }
  return points.slice(0, l).join('').trimEnd() + '…'
}
export { shortTitle, remaining, fit }
// Stable document numbers identify the proposal even when the comment period changes.
// Short captions never replace the full source title in a link or calendar.
const financeTitles = new Map([
  ['2026-21508', ['Credit union charter conversions', 'Charter conversions']],
  ['2026-21509', ['Nonconforming investment reserves', 'Investment reserves']],
  ['2026-21512', ['Member and shareholder notices', 'Member notices']],
  ['2026-23555', ['Executive pay disclosures', 'Executive pay']],
  ['2026-23669', ['Custodial deposits', 'Custodial deposits']],
  ['2026-23951', ['Consolidated Audit Trail funding', 'Audit trail funding']],
  ['2026-22495', ['Large-bank deposit insurance', 'Deposit insurance']],
  ['2026-24242', ['Large-bank deposit insurance', 'Deposit insurance']],
  ['2026-24896', ['Customer protection and ID', 'Customer protection']],
  ['2026-25395', ['Off-channel communications', 'Off-channel messages']],
  ['2026-25606', ['Securities lending reports', 'Securities lending']],
  ['2026-25711', ['Tokenized assets at broker-dealers', 'Tokenized assets']],
  ['2026-25756', ['Short position reporting', 'Short positions']],
])
export function financeLabel(e, small = false) {
  return (
    financeTitles.get(e.id)?.[small ? 1 : 0] ??
    e.title.replace(/; (?:Extension|Reopening) of Comment Period$/i, '')
  )
}
