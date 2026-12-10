// Operations that stop for the user to decide something; a dedicated modal or
// banner shows it, so callers show no toast for these.

export class ConflictError extends Error {
  constructor() {
    super('Stopped on conflicts');
    this.name = 'ConflictError';
  }
}

export class CheckoutConflictError extends Error {
  constructor() {
    super('checkout blocked: local changes would be overwritten');
    this.name = 'CheckoutConflictError';
  }
}

export class DivergentPullError extends Error {
  constructor() {
    super('Pull needs a merge or rebase choice');
    this.name = 'DivergentPullError';
  }
}

export class ConflictMarkersError extends Error {
  constructor(readonly files: string[]) {
    super(`Conflict markers left in ${files.join(', ')}`);
    this.name = 'ConflictMarkersError';
  }
}
