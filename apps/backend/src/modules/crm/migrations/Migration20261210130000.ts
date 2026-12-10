import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { STAFF_DIRECTORY_SCHEMA } from "../../../lib/woodright-desk/staff-directory-schema";
export class Migration20261210130000 extends Migration {
  async up(): Promise<void> {
    this.addSql(STAFF_DIRECTORY_SCHEMA);
  }
  async down(): Promise<void> {
    throw new Error(
      "Staff profiles require a reviewed forward repair; do not delete employee data",
    );
  }
}
