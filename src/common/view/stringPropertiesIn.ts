/**
 * stringPropertiesIn.ts
 *
 * Every string Property in a group of the StringManager tree, nested groups included. Text assembled
 * from several strings lists them as dependencies, so it is rebuilt when the language changes.
 */

import { ReadOnlyProperty } from "scenerystack/axon";

export function stringPropertiesIn(group: object): ReadOnlyProperty<unknown>[] {
  return Object.values(group).flatMap((value) =>
    value instanceof ReadOnlyProperty ? [value] : stringPropertiesIn(value as object),
  );
}
