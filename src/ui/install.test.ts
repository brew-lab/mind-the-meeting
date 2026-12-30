import { expect, test } from 'bun:test';
import integration from '../../custom_components/mind_the_meeting/manifest.json';
import { INSTALL, pagesOf } from './install';

const HOME = 'http://homeassistant.local:8123';

test('the links lead to the integration that is in this repository', () => {
  for (const link of [INSTALL, pagesOf(HOME).install]) {
    const { owner, repository, category } = Object.fromEntries(new URL(link).searchParams);
    expect(integration.documentation).toStartWith(`https://github.com/${owner}/${repository}/`);
    expect(category).toBe('integration');
  }
  for (const link of [pagesOf(HOME).add, pagesOf(HOME).open])
    expect(new URL(link).searchParams.get('domain')).toBe(integration.domain);
});

test('they stay in the Home Assistant that was found', () => {
  for (const link of Object.values(pagesOf(HOME)))
    expect(link).toStartWith(`${HOME}/_my_redirect/`);
});
