const SIGNATURE = "\n\n— 收藏夹";

export function verificationMail(link: string): { subject: string; text: string } {
  return {
    subject: "验证你的邮箱",
    text: [
      "你好，",
      "",
      "点击下面的链接完成邮箱验证，24 小时内有效：",
      link,
      "",
      "如果不是你本人注册，可以忽略这封邮件。",
      SIGNATURE,
    ].join("\n"),
  };
}

export function resetMail(link: string): { subject: string; text: string } {
  return {
    subject: "重置密码",
    text: [
      "你好，",
      "",
      "点击下面的链接设置新密码，1 小时内有效，且只能使用一次：",
      link,
      "",
      "如果不是你本人操作，可以忽略这封邮件，密码不会改变。",
      SIGNATURE,
    ].join("\n"),
  };
}
