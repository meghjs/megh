// Mail, notifications, storage and messaging fakes share one style: `assert*`
// methods, and `restore()` on the fake as well as on the class.
import "reflect-metadata";
import { afterEach, describe, expect, it } from "vitest";
import { Mailable } from "../src/mail/mailable";
import { Mailer, mailer } from "../src/mail/mailer";
import { MessageBus } from "../src/messaging/bus";
import { Notifier } from "../src/notifications";
import { Storage } from "../src/storage/storage";

class WelcomeMail extends Mailable {
  envelope() {
    return { subject: "Welcome", from: "app@example.com" };
  }
  content() {
    return { text: "Hi" };
  }
}

afterEach(() => {
  Mailer.restore();
  Notifier.restore();
  Storage.restore();
});

describe("test fakes", () => {
  it("the mailer helper sends through the fake", async () => {
    const mail = Mailer.fake();
    await mailer.to("ann@example.com").send(new WelcomeMail());
    mail.assertSent(WelcomeMail, (sent) => sent.hasTo("ann@example.com"));
  });

  it("messaging has assert* names", async () => {
    const bus = new MessageBus().configure({ transport: "memory" });
    const messaging = bus.fake();
    messaging.assertNothingDispatched();
    messaging.assertNothingQueued();
    await bus.publish("order.placed", { id: 1 });
    messaging.assertPublished("order.placed", (data) => data.id === 1);
    expect(() => messaging.assertPublished("order.paid")).toThrow(/order.paid/);
    expect(() => messaging.assertDispatched("order.placed")).toThrow();
    expect(() => messaging.assertQueued("emails")).toThrow(/emails/);
    messaging.assertNotDispatched("order.placed");

    messaging.restore();
    expect(bus.fakeRecorder).toBeUndefined();
    await bus.reset();
  });

  it("restore() on a storage fake undoes only that disk", () => {
    const local = Storage.fake("local");
    const s3 = Storage.fake("s3");
    expect(Storage.disk("local")).toBe(local);
    local.restore();
    expect(Storage.disk("local")).not.toBe(local);
    expect(Storage.disk("s3")).toBe(s3);
  });

  it("restore() on a notification fake sends again", async () => {
    const notifications = Notifier.fake();
    notifications.restore();
    await expect(
      new Notifier().send({ routeNotificationFor: () => null }, {
        via: () => ["mail"],
      } as never),
    ).rejects.toThrow(/toMail/);
    notifications.assertNothingSent();
  });
});
