import type { UserListItemDto } from '@kanimasave/shared';

export interface AssigneeOption {
  id: string;
  label: string;
}

/**
 * Opciones de «Asignar»: la persona usuaria va primero como «Yo (nombre)» para asignarse
 * a sí misma de un clic; el resto, en el orden recibido.
 */
export function assigneeOptions(
  people: readonly UserListItemDto[],
  me: { id: string; name: string } | null,
  meLabel: (name: string) => string,
): AssigneeOption[] {
  const others = people
    .filter((u) => u.id !== me?.id)
    .map((u) => ({ id: u.id, label: u.displayName }));
  if (!me) return others;
  const name = people.find((u) => u.id === me.id)?.displayName ?? me.name;
  return [{ id: me.id, label: meLabel(name) }, ...others];
}
