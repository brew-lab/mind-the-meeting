import { expect, test } from 'bun:test';
import integration from '../../custom_components/mind_the_meeting/manifest.json';
import { CONNECT, INSTALL } from './install';

test('the links lead to the integration that is in this repository', () => {
  const { owner, repository, category } = Object.fromEntries(new URL(INSTALL).searchParams);
  expect(integration.documentation).toStartWith(`https://github.com/${owner}/${repository}/`);
  expect(category).toBe('integration');
  expect(new URL(CONNECT).searchParams.get('domain')).toBe(integration.domain);
});
