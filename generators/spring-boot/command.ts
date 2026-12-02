import type { JHipsterCommandDefinition } from 'generator-jhipster';

import type Generator from './generator.js';

export default {
  configs: {},
} as const satisfies JHipsterCommandDefinition<Generator>;
