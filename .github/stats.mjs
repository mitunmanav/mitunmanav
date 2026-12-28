import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const query = `query($endCursor: String) {
  user(login: "mitunmanav") {
    repositories(first: 100, after: $endCursor, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      pageInfo { hasNextPage endCursor }
      nodes { stargazerCount }
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar { weeks { contributionDays { date contributionCount } } }
    }
  }
}`;

const pages = JSON.parse(execFileSync('gh', ['api', 'graphql', '--paginate', '--slurp', '-f', `query=${query}`]));
const repos = pages.flatMap(page => page.data.user.repositories.nodes);
const stars = repos.reduce((sum, repo) => sum + repo.stargazerCount, 0);
const activity = pages[0].data.user.contributionsCollection;
const counts = [stars, activity.totalCommitContributions, activity.totalPullRequestContributions, activity.totalIssueContributions];
assert(counts.every(n => Number.isSafeInteger(n) && n >= 0));

function digits(n, cx, cy, maxScale, maxWidth) {
  const text = String(n);
  const width = text.length * 6 - 1;
  const scale = Math.min(maxScale, maxWidth / width);
  const uses = [...text].map((d, j) => `<use href="#n${d}" x="${j * 6}"/>`).join('');
  return `<g transform="translate(${cx} ${cy}) scale(${scale}) translate(${-width / 2} -3.5)" fill="#fff3cf">${uses}</g>`;
}

function metric(n, i) {
  const width = Math.min((String(n).length * 6 - 1) * 3.5, 84);
  return `<use href="#icon${i}" transform="translate(${-(31+width)/2} 2) scale(2)"/>
  ${digits(n, 15.5, 12.5, 3.5, 84)}`;
}

const weeks = activity.contributionCalendar.weeks.slice(-8).map(({ contributionDays }) => {
  const start = new Date(contributionDays[0].date);
  const date = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const count = contributionDays.reduce((sum, day) => sum + day.contributionCount, 0);
  assert(Number.isSafeInteger(count) && count >= 0 && Number.isFinite(start.getTime()));
  return { date, count };
});
assert.equal(weeks.length, 8);
const peak = Math.max(1, ...weeks.map(w => w.count));
const buildings = weeks.map(({date, count}, i) => {
  const height = count ? Math.max(1, Math.round(77 * count / peak)) : 0;
  const current = i === weeks.length - 1;
  const color = current ? '#ffc180' : '#b8dcff';
  const tower = height ? `<rect y="${112-height}" width="40" height="${height}" fill="url(#${current ? 'current' : 'past'})"/>
    <rect y="${112-height}" width="40" height="${Math.min(height, 2)}" fill="${color}"/>` : '';
  return `<g transform="translate(${25 + i*66} 0)">
    ${tower}
    <g stroke="#221938" stroke-width="0.85" paint-order="stroke">${digits(count, 20, 97-height, 1.9, 55)}</g>
    <text x="20" y="132" fill="${color}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="14">${date}</text>
  </g>`;
}).join('\n');
const weekly = readFileSync('.github/weekly.svg', 'utf8').replace('{{weeks}}', buildings);
const weekAlt = 'Weekly contributions: ' + weeks.map(w => `${w.date}: ${w.count}`).join('; ') + '.';

const template = readFileSync('.github/harbor.svg', 'utf8');
const svg = template.replace(/\{\{(\d)\}\}/g, (_, i) => metric(counts[i], i));
const still = svg.replace(/<!-- motion -->[\s\S]*?<!-- end motion -->/, '');
const alt = `GitHub stats: ${stars} stars all time; ${counts[1]} commits, ${counts[2]} pull requests and ${counts[3]} issues in the past year.`;
const readme = readFileSync('README.md', 'utf8')
  .replace(/alt="Weekly contributions:[^"]*"/, `alt="${weekAlt}"`)
  .replace(/alt="GitHub stats:[^"]*"/, `alt="${alt}"`);
assert(readme.includes(weekAlt) && weekly.includes(buildings) && readme.includes(alt) && svg !== still && !svg.includes('{{'));
writeFileSync('assets/stats.svg', svg);
writeFileSync('assets/stats-still.svg', still);
writeFileSync('assets/weekly.svg', weekly);
writeFileSync('README.md', readme);
console.log(alt, weekAlt);
