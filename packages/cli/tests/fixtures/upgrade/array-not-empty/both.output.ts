import { ArrayNotEmpty } from "@meghjs/core";

export class OrderDto {
  @ArrayNotEmpty()
  items!: number[];

  @ArrayNotEmpty()
  tags!: string[];
}
