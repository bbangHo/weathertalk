package kr.weathertalk;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.library.freeze.FreezingArchRule;

/**
 * SQL은 저장소 클래스(이름이 Repository·Store로 끝남)에만 둔다. DB를 바꿀 때 고칠 곳이 저장소로 모이게 한다.
 * 지금 어긴 클래스는 src/test/resources/fence/archunit-store에 얼려 두고, 고치면 목록에서 빠진다(새 위반만 실패).
 */
class SqlLocationFenceTests {

	static final JavaClasses PRODUCT = new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
		.importPackages("kr.weathertalk");

	@Test
	void sqlStaysInRepositories() {
		ArchRule rule = noClasses().that()
			.haveSimpleNameNotEndingWith("Repository")
			.and()
			.haveSimpleNameNotEndingWith("Store")
			.should()
			.dependOnClassesThat()
			.areAssignableTo(JdbcClient.class)
			.orShould()
			.dependOnClassesThat()
			.areAssignableTo(JdbcTemplate.class)
			.orShould()
			.dependOnClassesThat()
			.areAssignableTo(NamedParameterJdbcTemplate.class)
			.because("SQL을 서비스·리스너에 흩으면 DB를 바꿀 때 고칠 곳을 놓친다. 같은 모듈의 internal에 XxxRepository를 만들어 SQL을 옮기고 서비스는 그 메서드를 부른다");
		FreezingArchRule.freeze(rule).check(PRODUCT);
	}

}
