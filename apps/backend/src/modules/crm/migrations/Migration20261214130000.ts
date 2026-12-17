import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { SALES_SCHEMA } from "../../../lib/woodright-desk/sales-schema";

export class Migration20261214130000 extends Migration {
  async up(): Promise<void> {
    this.addSql(SALES_SCHEMA);
  }

  async down(): Promise<void> {
    throw new Error("Saved sales and their history require a reviewed forward repair");
  }
}
