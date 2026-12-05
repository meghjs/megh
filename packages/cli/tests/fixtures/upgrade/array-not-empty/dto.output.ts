import { ArrayNotEmpty, IsString } from "@meghjs/core";

export class OrderDto {
  @ArrayNotEmpty()
  items!: number[];

  @IsString()
  note!: string;
}
