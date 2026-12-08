import type { MirrorState } from './types.js';
import { forkOptions } from './fork.js';

/** undefined : ne rien afficher ; null : sources du foyer uniquement. */
export function ambientProfile(
  state: MirrorState,
  alwaysShown: boolean = forkOptions.ambientAlwaysShown,
): string | null | undefined {
  if (!state.browserConnected) return undefined;
  if (
    state.presence.health !== 'ok' ||
    state.presence.state === 'absent' ||
    state.presence.peopleCount === 0 ||
    (state.privacyMode && state.presence.peopleCount > 1)
  )
    // Fork : sans personne devant le miroir, les informations du foyer restent affichées.
    return alwaysShown ? null : undefined;
  const profileId = state.activeProfile?.id;
  return profileId && state.presence.people.some((person) => person.profileId === profileId)
    ? profileId
    : null;
}
