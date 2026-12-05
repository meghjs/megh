import { ArrayNotEmpty } from "class-validator";
// TODO(megh-upgrade): Rename IsArrayNotEmpty to Megh's ArrayNotEmpty by hand: this file already uses the name ArrayNotEmpty for something else. See https://meghjs.github.io/next/getting-started/upgrading-next#isarraynotempty-is-now-arraynotempty
import { IsArrayNotEmpty } from "@meghjs/core";

export class OrderDto {
  @IsArrayNotEmpty()
  items!: number[];

  @ArrayNotEmpty()
  tags!: string[];
}
