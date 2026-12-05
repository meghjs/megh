import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  IsInt as CvIsInt,
  IsString as CvIsString,
  validateSync,
} from "class-validator";
import {
  Transform as CtTransform,
  Type as CtType,
  plainToInstance as ctPlainToInstance,
} from "class-transformer";
import { OmitType, PartialType, PickType } from "./map-types";
import { IsInt, IsString, MinLength } from "../validator/decorators";
import { validateDto } from "../validator/compiler";
import { Transform, Type, plainToInstance } from "../validator/transform";
import {
  OpenApiProperty,
  generateClassSchema,
} from "../openapi/swagger-schema";

class AddressDto {
  @IsString()
  city: string;
}

class CreateUserDto {
  @OpenApiProperty({ required: true, description: "Display name" })
  @IsString()
  @MinLength(3)
  name: string;

  @OpenApiProperty({ required: true })
  @IsInt()
  age: number;

  @Transform(({ value }) => String(value).toLowerCase())
  @IsString()
  email: string;

  @Type(() => AddressDto)
  address: AddressDto;

  @IsString()
  role: string = "member";
}

const paths = (dto: Function, body: object) =>
  (validateDto(dto as any, body).errors ?? []).map((e) => e.path).sort();

describe("mapped types", () => {
  it("names the derived class after the source", () => {
    expect(PartialType(CreateUserDto).name).toBe("PartialCreateUserDto");
    expect(PickType(CreateUserDto, ["name"]).name).toBe("PickCreateUserDto");
    expect(OmitType(CreateUserDto, ["name"]).name).toBe("OmitCreateUserDto");
  });

  it("does not extend the source class", () => {
    const Picked = PickType(CreateUserDto, ["name"]);
    expect(new Picked()).not.toBeInstanceOf(CreateUserDto);
  });

  it("leaves the source DTO's rules untouched", () => {
    PartialType(CreateUserDto);
    OmitType(CreateUserDto, ["name", "age"]);
    expect(paths(CreateUserDto, {})).toEqual([
      "address",
      "age",
      "email",
      "name",
    ]);
  });

  describe("PartialType", () => {
    const UpdateUserDto = PartialType(CreateUserDto);

    it("skips validation for missing and null fields only", () => {
      expect(paths(UpdateUserDto, {})).toEqual([]);
      expect(paths(UpdateUserDto, { name: null, age: undefined })).toEqual([]);
      expect(paths(UpdateUserDto, { name: "ab", age: "x" })).toEqual([
        "age",
        "name",
      ]);
    });

    it("drops `required` from @OpenApiProperty, on the copy only", () => {
      const derived = Reflect.getMetadata(
        "property:openapi",
        UpdateUserDto.prototype,
        "name",
      );
      expect(derived).toEqual({ required: false, description: "Display name" });
      expect(
        Reflect.getMetadata("property:openapi", CreateUserDto.prototype, "name")
          .required,
      ).toBe(true);
    });

    it("produces an OpenAPI schema with no required properties", () => {
      const schema = generateClassSchema(UpdateUserDto);
      expect(schema.required ?? []).toEqual([]);
      expect(Object.keys(schema.properties)).toEqual(
        expect.arrayContaining(["name", "age", "email", "address", "role"]),
      );
    });

    it("keeps defaults and transforms", () => {
      const dto = plainToInstance(UpdateUserDto, { email: "ADA@X.IO" });
      expect(dto).toMatchObject({ email: "ada@x.io", role: "member" });
    });
  });

  describe("PickType", () => {
    const NameDto = PickType(CreateUserDto, ["name", "role"]);

    it("keeps only the picked properties' rules", () => {
      expect(paths(NameDto, {})).toEqual(["name"]);
      // A dropped property is no longer part of the DTO at all.
      const { errors } = validateDto(NameDto as any, { name: "Ada", age: 3 });
      expect(errors).toEqual([
        {
          path: "age",
          constraints: { whitelistValidation: "property age should not exist" },
        },
      ]);
    });

    it("keeps only the picked properties in the OpenAPI schema", () => {
      const schema = generateClassSchema(NameDto);
      expect(Object.keys(schema.properties).sort()).toEqual(["name", "role"]);
      expect(schema.properties.name.description).toBe("Display name");
    });

    it("copies design:type for the picked properties only", () => {
      expect(
        Reflect.getMetadata("design:type", NameDto.prototype, "name"),
      ).toBe(String);
      expect(
        Reflect.getMetadata("design:type", NameDto.prototype, "age"),
      ).toBeUndefined();
    });

    it("sets defaults only for picked properties", () => {
      const OnlyName = PickType(CreateUserDto, ["name"]);
      expect(new OnlyName()).not.toHaveProperty("role");
      expect(new NameDto()).toHaveProperty("role", "member");
    });

    it("keeps @Type for nested DTOs", () => {
      const WithAddress = PickType(CreateUserDto, ["address"]);
      const dto = plainToInstance(WithAddress, { address: { city: "Dhaka" } });
      expect(dto.address).toBeInstanceOf(AddressDto);
    });

    it("picks properties declared on a parent DTO", () => {
      class AdminDto extends CreateUserDto {
        @IsString()
        level: string;
      }
      const Picked = PickType(AdminDto, ["name", "level"]);
      expect(paths(Picked, {})).toEqual(["level", "name"]);
    });
  });

  describe("OmitType", () => {
    it("drops the omitted properties' rules, schema and transforms", () => {
      const NoEmail = OmitType(CreateUserDto, ["email", "address"]);
      expect(paths(NoEmail, { name: "Ada", age: 3 })).toEqual([]);
      expect(paths(NoEmail, {})).toEqual(["age", "name"]);

      const schema = generateClassSchema(NoEmail);
      expect(Object.keys(schema.properties).sort()).toEqual([
        "age",
        "name",
        "role",
      ]);
      const dto = plainToInstance(NoEmail, { email: "ADA@X.IO" }) as any;
      expect(dto.email).toBe("ADA@X.IO");
    });
  });

  describe("with class-validator and class-transformer", () => {
    class CvDto {
      @CvIsString()
      @CtTransform(({ value }) => String(value).trim())
      name: string;

      @CvIsInt()
      @CtType(() => Number)
      age: number;
    }

    it("PickType keeps the picked @Transform and validation", () => {
      const NameOnly = PickType(CvDto, ["name"]);
      const dto = ctPlainToInstance(NameOnly, { name: "  Ada  ", age: "x" });
      expect(dto).toEqual({ name: "Ada", age: "x" });
      expect(validateSync(dto)).toEqual([]);
      expect(
        validateSync(Object.assign(new NameOnly(), { name: 1 })).map(
          (e) => e.property,
        ),
      ).toEqual(["name"]);
    });

    it("OmitType keeps @Type on the remaining properties", () => {
      const AgeOnly = OmitType(CvDto, ["name"]);
      const dto = ctPlainToInstance(AgeOnly, { age: "42", name: "  x " });
      expect(dto).toEqual({ age: 42, name: "  x " });
      expect(validateSync(dto)).toEqual([]);
    });

    it("PartialType makes class-validator fields optional", () => {
      const PartialCv = PartialType(CvDto);
      expect(validateSync(ctPlainToInstance(PartialCv, {}))).toEqual([]);
      expect(
        validateSync(ctPlainToInstance(PartialCv, { age: "x" })).map(
          (e) => e.property,
        ),
      ).toEqual(["age"]);
    });
  });

  it("builds an empty instance when the source constructor throws", () => {
    class Strict {
      @IsString()
      name: string = "x";

      constructor(input?: { name: string }) {
        if (!input) throw new Error("input required");
      }
    }
    const Picked = PickType(Strict, ["name"]);
    expect(() => new Picked()).not.toThrow();
    expect(Object.keys(new Picked())).toEqual([]);
  });
});
