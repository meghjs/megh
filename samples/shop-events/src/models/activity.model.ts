import { Model } from "@meghjs/core";

export type ActivityKind = "listener" | "broadcast" | "worker" | "queue" | "task";

export class Activity extends Model {
  static readonly table = "activity";
  static readonly timestamps = false;

  id!: number;
  kind!: ActivityKind;
  handler!: string;
  instance!: string;
  message!: string;
  created_at!: Date;
}
