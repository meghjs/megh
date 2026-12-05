import { IsArrayNotEmpty, IsString } from "@meghjs/core";

export class OrderDto {
  @IsArrayNotEmpty()
  items!: number[];

  @IsString()
  note!: string;
}
