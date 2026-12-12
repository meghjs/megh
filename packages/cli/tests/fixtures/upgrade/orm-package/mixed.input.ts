import { AppService, Column, Model, PrimaryKey, Table, type Row } from "@meghjs/core";

@Table("posts")
export class Post extends Model {
  @PrimaryKey() @Column() id!: number;
}

export class PostService extends AppService {
  find(id: number): Promise<Row<Post> | undefined> {
    return Post.find(id);
  }
}
