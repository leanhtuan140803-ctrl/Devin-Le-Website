/** A structure by the words a reader knows it by: "Debt fund" for "Scenario A: Debt fund". */
export const plainName = (name: string) => (name.includes(':') ? name.slice(name.indexOf(':') + 1).trim() : name);
