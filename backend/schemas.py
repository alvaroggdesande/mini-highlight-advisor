from pydantic import BaseModel, Field, field_validator

from mini_highlight_advisor.palette import valid_hex


def _normalise_hex(value: str) -> str:
    normalised = valid_hex(value)
    if normalised is None:
        raise ValueError("expected a hex color like #aabbcc")
    return normalised


class PaintColorModel(BaseModel):
    name: str
    hex: str
    brand: str | None = None
    paint_range: str | None = None
    code: str = ""
    finish: str = "matte"

    _validate_hex = field_validator("hex")(_normalise_hex)


class RegionModel(BaseModel):
    name: str
    rings: list[list[tuple[float, float]]]
    palette: list[PaintColorModel]
    coverage: list[float]
    material: str = "matte"


class WholeModel(BaseModel):
    palette: list[PaintColorModel]
    coverage: list[float]
    material: str = "matte"


class GlowModel(BaseModel):
    """One coloured light on the preview. x, y are pixels in the uploaded photo."""
    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    colour: str
    strength: float = Field(0.6, ge=0, le=1)
    reach: float = Field(0.2, gt=0, le=1)
    dark: float = Field(0.5, ge=0, le=1)

    _validate_colour = field_validator("colour")(_normalise_hex)


class SettingsModel(BaseModel):
    edge_hl: bool = True
    edge_extreme: bool = False
    edge_sens: float = 0.5
    relief_cap: bool = True
    per_region_norm: bool = False
    smooth_preview: bool = True
    glow: GlowModel | None = None


class AnalyzeRequest(BaseModel):
    photo_id: str
    whole: WholeModel
    settings: SettingsModel = Field(default_factory=SettingsModel)
    regions: list[RegionModel] = Field(default_factory=list)


class RegionColorSpec(BaseModel):
    region_name: str
    surface: str
    tone: str | None = None
    n_bands: int
    is_anchor: bool = False


class SchemeGenerateRequest(BaseModel):
    specs: list[RegionColorSpec]
    anchor_name: str
    anchor_hex: str
    mood: str = "neutral"
    variant: str = "complementary"
    owned_codes: list[str] = Field(default_factory=list)

    _validate_anchor_hex = field_validator("anchor_hex")(_normalise_hex)


class RampGenerateRequest(BaseModel):
    midtone_hex: str = "#808080"
    n: int
    variant: str = "ramp"
    blend_hexes: list[str] | None = None

    _validate_midtone_hex = field_validator("midtone_hex")(_normalise_hex)

    @field_validator("blend_hexes")
    @classmethod
    def _validate_blend_hexes(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        if len(value) != 2:
            raise ValueError("expected exactly two blend colors")
        return [_normalise_hex(hex_value) for hex_value in value]


class MatchRequest(BaseModel):
    hex: str
    finish: str = "matte"
    owned_codes: list[str] = Field(default_factory=list)

    _validate_hex = field_validator("hex")(_normalise_hex)


class RecipeStepModel(BaseModel):
    label: str
    hex: str
    paint_ref: str | None = None

    _validate_hex = field_validator("hex")(_normalise_hex)


class RecipeModel(BaseModel):
    name: str
    steps: list[RecipeStepModel]


class StepImageDto(BaseModel):
    index: int
    label: str
    kind: str  # "band" | "edge" | "shade" | "osl"
    zone_png: str
    cumulative_png: str
    exact_png: str | None
    is_last: bool
    paint_name: str | None = None
    paint_hex: str | None = None
    paint_code: str | None = None
    paint_finish: str | None = None
    dark_beneath: bool = False   # osl only: needs a light undercoat to show


class RegionPlanDto(BaseModel):
    name: str
    roles: list[str]
    coverage: list[float]
    steps: list[StepImageDto]


class StepsResponse(BaseModel):
    plans: list[RegionPlanDto]


class PlanNameDto(BaseModel):
    name: str


class PlansManifestResponse(BaseModel):
    plans: list[PlanNameDto]


class SaveProjectRequest(BaseModel):
    name: str
    active_angle: int = 0
    angles: list[dict] = Field(default_factory=list)
