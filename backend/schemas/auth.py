from pydantic import BaseModel, ConfigDict, EmailStr, Field


class Profile(BaseModel):
    id: int
    name: str
    username: str
    email: str


class Register(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=100, pattern=r"\S")
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,40}$")
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class Login(BaseModel):
    username: str = Field(description="Username or email", max_length=254)
    password: str = Field(max_length=128)
