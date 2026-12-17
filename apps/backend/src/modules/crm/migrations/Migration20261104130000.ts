import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { ORDER_REVISION_SCHEMA } from "../../../lib/woodright-desk/order-revision-schema";
export class Migration20261104130000 extends Migration {
  async up(): Promise<void> { this.addSql(ORDER_REVISION_SCHEMA); }
  async down(): Promise<void> {
    throw new Error("Saved order agreements require reviewed forward repair; no destructive rollback");
  }
}
