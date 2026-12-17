/**
 * Voice entries the user opened on the add screen and saved there. The voice list drops an entry
 * only once it is saved, so cancelling the add screen keeps it on the list.
 */
const saved = new Set<string>();

export const markVoiceEditSaved = (id: string) => { saved.add(id); };
/** True once, if the entry with this id was saved. */
export const takeVoiceEditSaved = (id: string) => saved.delete(id);
