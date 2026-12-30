/** Where the integration is, and what to send to whoever adds it. */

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

export const REQUEST = `Could you add OnAir to our Home Assistant? It shows at home when I'm in a Google Meet call, and whether my camera and microphone are on, so that a light by the door can tell.

1. Open this link and install OnAir:
${INSTALL}

2. At the end, Home Assistant shows an invitation. Please send it to me.`;
