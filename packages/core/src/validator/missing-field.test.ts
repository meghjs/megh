import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as cv from "class-validator";
import { MeghTest } from "../core/testing";
import { Controller } from "../http/controller";
import { Body } from "../http/params";
import { Post } from "../http/route-methods";
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "./index";

class TodoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;

  @IsInt()
  @Min(1)
  @Max(5)
  priority!: number;
}

class CvTodoDto {
  @cv.IsString()
  @cv.IsNotEmpty()
  @cv.MaxLength(100)
  title!: string;

  @cv.IsInt()
  @cv.Min(1)
  @cv.Max(5)
  priority!: number;
}

class NameDto {
  @IsString()
  @MinLength(3)
  @MaxLength(5)
  name!: string;
}

@Controller("/todos")
class TodosController {
  @Post("/megh")
  megh(@Body() body: TodoDto) {
    return body;
  }
  @Post("/cv")
  cv(@Body() body: CvTodoDto) {
    return body;
  }
  @Post("/name")
  name(@Body() body: NameDto) {
    return body;
  }
}

describe("a missing required field", () => {
  const t = MeghTest.createTestApplication({ controllers: [TodosController] });
  beforeAll(() => t.ready());
  afterAll(() => t.close());

  it.each(["megh", "cv"])("is reported once (%s DTO)", async (kind) => {
    const res = await t.post(`/todos/${kind}`, { payload: { title: null } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      code: 400,
      status: "Error",
      message: "title should not be empty; priority must be an integer number",
      errors: [
        {
          path: "title",
          constraints: { isNotEmpty: "title should not be empty" },
        },
        {
          path: "priority",
          constraints: { isInt: "priority must be an integer number" },
        },
      ],
    });
  });

  it("falls back to the topmost rule, and keeps every rule for a present value", async () => {
    const missing = await t.post("/todos/name", { payload: {} });
    expect(missing.json().message).toBe("name must be a string");
    const present = await t.post("/todos/name", { payload: { name: 7 } });
    expect(Object.keys(present.json().errors[0].constraints).sort()).toEqual([
      "isString",
      "maxLength",
      "minLength",
    ]);
  });
});
