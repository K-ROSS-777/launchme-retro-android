// Where game pictures come from. The Windows app serves them through its launchme:// protocol; the Android build
// (launch-me-android) sets window.launchmeMedia to a function that points at its packed picture files.
// kind: art, thumb, blur, state or frame; id: the game id, already URL-encoded by the caller.
type MediaFn = (kind: string, id: string) => string
const custom = (window as unknown as { launchmeMedia?: MediaFn }).launchmeMedia
export const media: MediaFn = custom ?? ((kind, id) => `launchme://${kind}/${id}`)
