// A local host injects its verified GameMapTool router and session.
// Only pass plain JSON data in draft. No module is fetched from a prompt URL.
export async function dispatchPrompt({router, session, inputId, target}, draft) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft) ||
      Object.keys(draft).some(k => !['prompt','params'].includes(k)) ||
      typeof draft.prompt !== 'string') throw Error('Expected prompt and optional params');
  if (!session || typeof session.dispatch !== 'function') throw Error('Host session required');
  if (!inputId || session.inputId !== inputId) throw Error('Input revision changed');
  const stage = router.resolveSkill({prompt: draft.prompt});
  // This thin profile accepts only the installed release's canonical stage URL.
  if (!draft.prompt.includes(router.skillURL(stage))) throw Error('Use the pinned stage URL');
  const request = {prompt:draft.prompt, inputId};
  if (stage === 'geometry' || stage === 'shading') {
    if (typeof target !== 'string' || !target.trim()) throw Error('Select a registered part');
    request.target = target;
  } else if (target !== undefined) throw Error('Unexpected object scope');
  if (draft.params !== undefined) request.params = structuredClone(draft.params);
  const receipt = await session.dispatch(request);
  if (receipt?.status !== 'candidate' || receipt.job?.stage !== stage ||
      receipt.job?.inputId !== inputId || (receipt.job?.target ?? undefined) !== target ||
      !receipt.result?.evidence) throw Error('Unverified receipt. Reconcile the host before retrying.');
  return receipt;
}
