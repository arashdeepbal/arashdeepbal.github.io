import type { Database, Json } from "./types";

type Rpc<Args, Returns> = { Args: Args; Returns: Returns };
type Trip = { p_id: string };

/** Ledger RPCs declared by 20261227130000_trip_members_and_ledger.sql. */
export type ChopDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & {
    Functions: {
      chop_create_trip: Rpc<Trip & { p_name: string }, string>;
      chop_join_trip: Rpc<{ p_code: string; p_trip_id?: string }, string | null>;
      chop_get_trip: Rpc<Trip, Json>;
      chop_rename_trip: Rpc<Trip & { p_name: string }, undefined>;
      chop_save_people: Rpc<Trip & { p_people: Json; p_create: boolean }, undefined>;
      chop_change_participant: Rpc<Trip & { p_person: string; p_restore: boolean }, "restored" | "archived" | "deleted">;
      chop_save_bill: Rpc<Trip & { p_item: Json; p_bill_revision?: number }, Json>;
      chop_delete_bill: Rpc<Trip & { p_bill: string }, undefined>;
      chop_record_payment: Rpc<Trip & {
        p_request: string;
        p_revision: number;
        p_from: string;
        p_to: string;
        p_currency: string;
        p_amount: number;
      }, Json>;
      chop_undo_payment: Rpc<Trip & { p_payment: string }, undefined>;
      chop_save_conversion: Rpc<Trip & { p_revision: number; p_settings: Json }, undefined>;
    };
  };
};
