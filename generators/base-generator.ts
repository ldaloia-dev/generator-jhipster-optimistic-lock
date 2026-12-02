import type { JHipsterCommandDefinition } from 'generator-jhipster';
import type {
  Application as BaseApplication,
  Config as BaseConfig,
  Entity as BaseEntity,
  Options as BaseOptions,
  Source as BaseSource,
} from 'generator-jhipster/generators/app';
import BaseApplicationGenerator from 'generator-jhipster/generators/base-application';

type OptimisticLockBlueprintConfig = any;

type OptimisticLockEntity = BaseEntity;

export type OptimisticLockApplication = BaseApplication<OptimisticLockEntity> & {
  OptimisticLockEventChangelogDate: string;
  auditedEntities: string[];
};

type OptimisticLockOptions = BaseOptions;

type OptimisticLockSource = BaseSource;

export default class OptimisticLockApplicationGenerator extends BaseApplicationGenerator<
  OptimisticLockEntity,
  OptimisticLockApplication,
  BaseConfig,
  OptimisticLockOptions,
  OptimisticLockSource
> {
  declare blueprintConfig: OptimisticLockBlueprintConfig;
}

export const asCommand = <const Def extends JHipsterCommandDefinition<OptimisticLockApplicationGenerator>>(command: Def): Def => command;
