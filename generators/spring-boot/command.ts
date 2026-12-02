import type { JHipsterCommandDefinition } from 'generator-jhipster';

import type Generator from './generator.ts';

export default {
  configs: {
    optimisticLockAllEntities: {
      description: 'Add optimistic locking (@Version) to every SQL entity, not only the ones annotated with @OptimisticLock',
      cli: {
        type: Boolean,
      },
      jdl: {
        type: 'boolean',
        tokenType: 'BOOLEAN',
      },
      default: false,
      scope: 'storage',
    },
  },
} as const satisfies JHipsterCommandDefinition<Generator>;
