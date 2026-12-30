/** Where the integration is. */

/** The public repository of the integration. TO DECIDE: `bun run package` refuses to go on without it. */
const REPOSITORY = { owner: 'to-be-decided', name: 'onair' };

const MY = 'https://my.home-assistant.io/redirect';

/**
 * Opens the integration in Home Assistant's Marketplace, or in HACS. This comes before `CONNECT`, which says that Home
 * Assistant must be updated when the integration is not there.
 */
export const INSTALL = `${MY}/hacs_repository/?${new URLSearchParams({
  owner: REPOSITORY.owner,
  repository: REPOSITORY.name,
  category: 'integration',
})}`;

/** Starts the setup of the integration, or shows its invitation again. */
export const CONNECT = `${MY}/config_flow_start/?domain=onair`;
