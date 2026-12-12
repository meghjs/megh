import { AppService } from "@meghjs/core";
import { Column, Model, PrimaryKey, Table, type Row } from "@meghjs/orm";

@Table("posts")
export class Post extends Model {
  @PrimaryKey() @Column() id!: number;
}

export class PostService extends AppService {
  find(id: number): Promise<Row<Post> | undefined> {
    return Post.find(id);
  }
}
