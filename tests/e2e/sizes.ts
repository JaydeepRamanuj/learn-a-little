/**
 * The smallest a control may be at the usual button size: 32 px high on a laptop and 36 on a phone, and 28 and 32 for
 * the small ones (docs/specs/07-new-ui.md, D144).
 */
export const smallest = (project: string) => (project === 'phone' ? 32 : 28)
