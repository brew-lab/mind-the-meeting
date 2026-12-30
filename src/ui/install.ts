/** Where the integration is, and the pages of Home Assistant that lead there. */

const REPOSITORY = { owner: 'brew-lab', name: 'mind-the-meeting' };
const DOMAIN = 'mind_the_meeting';

const PAGE = `hacs_repository/?${new URLSearchParams({
  owner: REPOSITORY.owner,
  repository: REPOSITORY.name,
  category: 'integration',
})}`;

/** For somebody whose address we do not know. This website of Home Assistant asks them for it, and goes there. */
export const INSTALL = `https://my.home-assistant.io/redirect/${PAGE}`;

/** The same paths, without that website in between. */
export function pagesOf(home: string): Record<'install' | 'add' | 'open', string> {
  const redirect = `${home}/_my_redirect`;
  return {
    /** The integration in the Marketplace, or in HACS. */
    install: `${redirect}/${PAGE.replace('/?', '?')}`,
    /** Asks whether to set it up. If it is not installed, it says that Home Assistant must be updated. */
    add: `${redirect}/config_flow_start?domain=${DOMAIN}`,
    /** Its page, with the button for the next computer. */
    open: `${redirect}/integration?domain=${DOMAIN}`,
  };
}
