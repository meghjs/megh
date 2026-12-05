import { ArrayNotEmpty } from "class-validator";
import { IsArrayNotEmpty } from "@meghjs/core";

export class OrderDto {
  @IsArrayNotEmpty()
  items!: number[];

  @ArrayNotEmpty()
  tags!: string[];
}
