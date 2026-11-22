import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { JwtUserPayload } from '@app/contracts';

export const CurrentUser = createParamDecorator(
  (data: keyof JwtUserPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user: JwtUserPayload | undefined = request.user;
    return data ? user?.[data] : user;
  },
);
