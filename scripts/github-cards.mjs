// Generates assets/stats-{dark,light}.svg and assets/activity-{dark,light}.svg
// from the GitHub GraphQL API. Run by .github/workflows/github-cards.yml.
import { writeFileSync } from "node:fs";

const USER = process.env.GH_USER || "bonaquegar-sudo";
const TOKEN = process.env.GITHUB_TOKEN;
const DAYS = 31;

const themes = {
  dark: { bg: "#111213", border: "#303234", text: "#ECECEA", muted: "#A4A8AF", accent: "#5CBFA9", grid: "#26282A" },
  light: { bg: "#FFFFFF", border: "#D0D7DE", text: "#1F2328", muted: "#57606A", accent: "#0E5A4F", grid: "#EAEEF2" },
};

const query = `query($login: String!) {
  user(login: $login) {
    name login createdAt
    followers { totalCount }
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, first: 100) {
      totalCount nodes { stargazerCount }
    }
    repositoriesContributedTo(contributionTypes: [COMMIT, PULL_REQUEST, ISSUE], first: 1) { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login: USER } }),
});
const json = await res.json();
if (json.errors || !json.data?.user) throw new Error(JSON.stringify(json.errors || json));
const u = json.data.user;
const cc = u.contributionsCollection;

const stats = [
  ["Contributions (last year)", cc.contributionCalendar.totalContributions],
  ["Commits (last year)", cc.totalCommitContributions + cc.restrictedContributionsCount],
  ["Pull requests", u.pullRequests.totalCount],
  ["Public repos", u.repositories.totalCount],
  ["Stars", u.repositories.nodes.reduce((s, r) => s + r.stargazerCount, 0)],
  ["Contributed to", u.repositoriesContributedTo.totalCount],
];

const days = cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays).slice(-DAYS);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const font = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

function statsCard(t) {
  const W = 460, H = 170;
  const rows = stats.map(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 24 + col * 216, y = 72 + row * 32;
    return `<text x="${x}" y="${y}" class="l">${esc(label)}</text><text x="${x + 196}" y="${y}" class="v" text-anchor="end">${esc(value)}</text>`;
  }).join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub stats for ${esc(u.login)}">
  <style>text{font-family:${font}}.t{fill:${t.accent};font-size:16px;font-weight:600}.l{fill:${t.muted};font-size:12px}.v{fill:${t.text};font-size:13px;font-weight:600}</style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${t.bg}" stroke="${t.border}"/>
  <text x="24" y="36" class="t">${esc(u.name || u.login)} · GitHub</text>
  ${rows}
</svg>\n`;
}

function activityCard(t) {
  const W = 840, H = 260, L = 48, R = 20, T = 48, B = 44;
  const pw = W - L - R, ph = H - T - B;
  const max = Math.max(4, ...days.map((d) => d.contributionCount));
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const x = (i) => L + (days.length === 1 ? 0 : (i * pw) / (days.length - 1));
  const y = (v) => T + ph - (v / top) * ph;
  const pts = days.map((d, i) => `${x(i).toFixed(1)},${y(d.contributionCount).toFixed(1)}`);
  const grid = [0, 1, 2, 3, 4].map((k) => {
    const v = k * step, yy = y(v).toFixed(1);
    return `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="${t.grid}"/><text x="${L - 8}" y="${yy}" class="a" text-anchor="end" dominant-baseline="middle">${v}</text>`;
  }).join("");
  const labels = days.map((d, i) => (i % 5 === 0 || i === days.length - 1)
    ? `<text x="${x(i).toFixed(1)}" y="${H - B + 18}" class="a" text-anchor="middle">${d.date.slice(8, 10)}/${d.date.slice(5, 7)}</text>` : "").join("");
  const dots = days.map((d, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(d.contributionCount).toFixed(1)}" r="2.5" fill="${t.text}"><title>${d.date}: ${d.contributionCount}</title></circle>`).join("");
  const area = `M${x(0).toFixed(1)},${y(0)} L${pts.join(" L")} L${x(days.length - 1).toFixed(1)},${y(0)} Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Contributions in the last ${DAYS} days">
  <style>text{font-family:${font}}.t{fill:${t.accent};font-size:15px;font-weight:600}.a{fill:${t.muted};font-size:11px}</style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${t.bg}" stroke="${t.border}"/>
  <text x="${W / 2}" y="28" class="t" text-anchor="middle">Contributions · last ${DAYS} days</text>
  ${grid}
  <path d="${area}" fill="${t.accent}" fill-opacity="0.18"/>
  <polyline points="${pts.join(" ")}" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linejoin="round"/>
  ${dots}${labels}
</svg>\n`;
}

for (const [name, t] of Object.entries(themes)) {
  writeFileSync(`assets/stats-${name}.svg`, statsCard(t));
  writeFileSync(`assets/activity-${name}.svg`, activityCard(t));
}
console.log("Cards generated for", u.login);
