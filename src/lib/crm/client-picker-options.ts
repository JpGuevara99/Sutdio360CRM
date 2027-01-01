import { clientFullName } from "@/lib/crm/labels";
import type { Client } from "@/lib/crm/types";

/** Clientes para `ClientPicker`. */
export function clientPickerOptions(clients: Client[]) {
  return clients.map((c) => ({
    id: c.id,
    name: clientFullName(c),
    code: c.leadCode,
  }));
}
